import React from 'react';
import { type HostClient } from '@openchamber/sdk';

import { evaluateBridgeCall } from './agent-bridge';

type BridgePhase =
  | { state: 'idle' }
  | { state: 'writing' }
  | { state: 'written'; message: string }
  | { state: 'failed'; message: string };

type ResolvedPhase = { state: 'written'; message: string } | { state: 'failed'; message: string };

export type BridgeOutcome = {
  ok: boolean;
  message: string;
};

export const applyBridgeCall = async (host: HostClient, args: Record<string, unknown>): Promise<BridgeOutcome> => {
  const call = evaluateBridgeCall(args);
  if (call.kind === 'error') return { ok: false, message: `Refused: ${call.error}` };
  try {
    await host.writeFile(call.path, call.content);
    return { ok: true, message: `Written to ${call.path}. An open editor reloads with the new drawing.` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `The host refused the write: ${message}` };
  }
};

type AgentBridgeBlockProps = { host: HostClient };

export const AgentBridgeBlock: React.FC<AgentBridgeBlockProps> = ({ host }) => {
  const [call, setCall] = React.useState<{ name: string; args: Record<string, string>; answered: string | null } | null>(null);
  const [phase, setPhase] = React.useState<BridgePhase>({ state: 'idle' });

  React.useEffect(
    () =>
      host.onBlock((next) => {
        setCall({ name: next.name, args: next.args, answered: next.answered });
        setPhase({ state: 'idle' });
      }),
    [host],
  );

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const resize = () => {
      void host.setHeight(Math.max(64, root.getBoundingClientRect().height));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    return () => observer.disconnect();
  }, [host, call, phase]);

  const path = call ? String(call.args.path ?? '') : '';
  const content = call ? String(call.args.content ?? '') : '';
  const applied = phase.state === 'written' || phase.state === 'failed';

  const apply = React.useCallback(async (): Promise<ResolvedPhase | null> => {
    if (!call || phase.state === 'writing' || applied) return null;
    setPhase({ state: 'writing' });
    const outcome = await applyBridgeCall(host, call.args);
    return outcome.ok ? { state: 'written', message: outcome.message } : { state: 'failed', message: outcome.message };
  }, [applied, call, host, phase]);

  return (
    <div ref={rootRef} className="oc-bridge">
      <p className="oc-bridge-title">{call ? `Excalidraw drawing for ${path || 'no path'}` : 'Excalidraw agent bridge'}</p>
      <p className="oc-bridge-meta">{content.length.toLocaleString()} characters of scene text</p>
      {phase.state === 'writing' && <p className="oc-bridge-status">Writing…</p>}
      {phase.state === 'written' && <p className="oc-bridge-status">{phase.message}</p>}
      {phase.state === 'failed' && <p className="oc-bridge-status oc-bridge-error">{phase.message}</p>}
      {call?.answered && <p className="oc-bridge-status">Answered: {call.answered}</p>}
      {!call?.answered && (
        <button
          type="button"
          className="oc-bridge-apply"
          disabled={phase.state === 'writing' || applied}
          onClick={() =>
            void apply().then((next) => {
              if (!next) return;
              setPhase(next);
              void host.answerBlock(next.message);
            })
          }
        >
          Write drawing
        </button>
      )}
    </div>
  );
};
