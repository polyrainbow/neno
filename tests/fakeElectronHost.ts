/*
  A stand-in for the Electron preload, for tests that need what only the
  desktop app shows (git and sync settings, the sync indicator). It
  defines `window.neno` before the app starts and serves the storage
  bridge from memory, so a graph folder opens without Electron, a disk
  or git.

  Covers the parts of the bridge an empty graph uses: the `storage.…`
  and `git.…` methods of electron/storage/bridge.ts and the
  STORAGE_PORT_MESSAGE handoff of electron/preload.ts.
*/

import { type Page } from "@playwright/test";
import { type SyncStatus } from "../src/lib/git/types";

export const FAKE_FOLDER_PATH = "/Users/neno/graph";

const fakeHostScript = (
  { folderPath, syncStatus }: {
    folderPath: string;
    syncStatus: SyncStatus | null;
  },
) => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const files = new Map<string, Uint8Array>();
  const readStreams = new Map<number, Uint8Array>();
  const writeStreams = new Map<number, {
    path: string;
    chunks: Uint8Array[];
  }>();
  let nextStreamId = 1;

  const notFound = (path: string) => Object.assign(
    new Error("ENOENT: no such file or directory, open '" + path + "'"),
    { code: "ENOENT" },
  );

  const read = (path: string): Uint8Array => {
    const data = files.get(path);
    if (!data) throw notFound(path);
    return data;
  };

  const concat = (chunks: Uint8Array[]): Uint8Array => {
    const out = new Uint8Array(
      chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0),
    );
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  };

  const methods: Record<string, (...args: never[]) => unknown> = {
    "storage.readObjectAsString": (path: string) => decoder.decode(read(path)),
    "storage.readObjectsAsStrings": (paths: string[]) =>
      paths.map((path) => decoder.decode(read(path))),
    "storage.getAllObjectNames": () => [...files.keys()],
    "storage.writeObject": (path: string, data: string) => {
      files.set(path, encoder.encode(data));
    },
    "storage.removeObject": (path: string) => {
      files.delete(path);
    },
    "storage.renameObject": (path: string, newPath: string) => {
      files.set(newPath, read(path));
      files.delete(path);
    },
    "storage.getObjectSize": (path: string) => read(path).byteLength,
    "storage.getTotalSize": () => [...files.values()]
      .reduce((sum, data) => sum + data.byteLength, 0),
    "storage.listSubDirectories": () => [],
    "storage.openRead": (path: string) => {
      const data = read(path);
      const streamId = nextStreamId++;
      readStreams.set(streamId, data);
      return { streamId, size: data.byteLength };
    },
    // The whole object in one chunk, then the end of the stream.
    "storage.readChunk": (streamId: number) => {
      const data = readStreams.get(streamId);
      readStreams.delete(streamId);
      return data ? data.slice().buffer : null;
    },
    "storage.closeRead": (streamId: number) => {
      readStreams.delete(streamId);
    },
    "storage.openWrite": (path: string) => {
      const streamId = nextStreamId++;
      writeStreams.set(streamId, { path, chunks: [] });
      return { streamId };
    },
    "storage.writeChunk": (streamId: number, chunk: ArrayBuffer) => {
      writeStreams.get(streamId)?.chunks.push(new Uint8Array(chunk));
    },
    "storage.closeWrite": (streamId: number) => {
      const session = writeStreams.get(streamId);
      if (!session) throw new Error("Unknown write stream: " + streamId);
      writeStreams.delete(streamId);
      const data = concat(session.chunks);
      files.set(session.path, data);
      return data.byteLength;
    },
    "storage.abortWrite": (streamId: number) => {
      writeStreams.delete(streamId);
    },
    "git.hasRepo": () => syncStatus?.repo ?? false,
    "git.setAuthor": () => undefined,
    "git.init": () => undefined,
    "git.commit": () => "0000000000000000000000000000000000000000",
    "git.log": () => [],
    "git.diff": () => [],
  };

  const serve = (port: MessagePort) => {
    port.onmessage = async (event: MessageEvent) => {
      const { id, method, args } = event.data as {
        id: number;
        method: string;
        args: never[];
      };
      try {
        const fn = methods[method];
        if (!fn) throw new Error("Unknown bridge method: " + method);
        port.postMessage({ id, result: await fn(...args) });
      } catch (e) {
        port.postMessage({
          id,
          error: e instanceof Error ? e.message : String(e),
          errorCode: (e as { code?: string }).code,
        });
      }
    };
  };

  const noop = () => undefined;

  Object.defineProperty(window, "neno", {
    value: Object.freeze({
      platform: "electron",
      pickFolder: async () => folderPath,
      getLastFolder: async () => folderPath,
      setLastFolder: async () => undefined,
      pickFilesToOpen: async () => [],
      pickFileToSave: async () => null,
      writeChunk: async () => undefined,
      closeWrite: async () => undefined,
      abortWrite: async () => undefined,
      connectStorage: async () => {
        const { port1, port2 } = new MessageChannel();
        serve(port1);
        window.postMessage({ type: "neno:storage-port" }, "*", [port2]);
      },
      setUnsavedChanges: async () => undefined,
      onFindCommand: () => noop,
      onHistoryCommand: () => noop,
      getSyncStatus: async () => syncStatus,
      setAutoSync: async (enabled: boolean) => {
        if (!syncStatus) throw new Error("Git is not installed");
        return { ...syncStatus, enabled };
      },
      syncNow: async () => undefined,
      onSyncStatus: () => noop,
    }),
  });
};

/** Must be called before page.goto. */
export const installFakeElectronHost = async (
  page: Page,
  syncStatus: SyncStatus | null,
): Promise<void> => {
  await page.addInitScript(
    fakeHostScript,
    { folderPath: FAKE_FOLDER_PATH, syncStatus },
  );
};
