declare module 'y-protocols/awareness' {
  import * as Y from 'yjs';

  export class Awareness {
    constructor(ydoc: Y.Doc);
    getStates(): Map<number, any>;
    setLocalState(state: any): void;
    setLocalStateField(field: string, value: any): void;
    on(event: 'update', handler: (change: { added: number[]; updated: number[]; removed: number[] }, origin: any) => void): void;
    off(event: 'update', handler: (change: { added: number[]; updated: number[]; removed: number[] }, origin: any) => void): void;
    destroy(): void;
  }

  export const awarenessProtocol: {
    Awareness: typeof Awareness;
    getUniqueClientID: () => number;
    messageYjsAwareness: number;
    encodeAwarenessUpdate: (awareness: Awareness, clients: number[]) => Uint8Array;
    applyAwarenessUpdate: (awareness: Awareness, update: Uint8Array, origin: any) => void;
    removeAwarenessStates: (awareness: Awareness, clients: number[], origin: any) => void;
    writeAwarenessState: (encoder: any, awareness: Awareness) => void;
    writeAwarenessUpdate: (encoder: any, changedClients: number[], awareness: Awareness) => void;
  };
}

declare module 'y-protocols/sync' {
  import * as Y from 'yjs';

  export const syncProtocol: {
    readSyncMessage: (decoder: any, encoder: any, ydoc: Y.Doc, transactionOrigin: any) => void;
    writeSyncStep1: (encoder: any, ydoc: Y.Doc) => void;
    writeSyncStep2: (decoder: any, encoder: any, ydoc: Y.Doc) => void;
    writeUpdate: (encoder: any, update: Uint8Array) => void;
  };
}

declare module 'y-protocols' {
  import { awarenessProtocol } from 'y-protocols/awareness';
  import { syncProtocol } from 'y-protocols/sync';
  export { awarenessProtocol, syncProtocol };
}
