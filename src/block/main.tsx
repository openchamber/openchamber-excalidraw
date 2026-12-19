import React from 'react';
import { createRoot } from 'react-dom/client';
import { connectHost } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';

import { AgentBridgeBlock } from '../AgentBridgeBlock';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root');

const host = connectHost();
host.onReady((context: { theme: { mode: 'light' | 'dark' } }) => applyHostReady(context as never, document.documentElement));
createRoot(container).render(<AgentBridgeBlock host={host} />);
