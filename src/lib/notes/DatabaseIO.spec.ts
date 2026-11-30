import { describe, expect, it } from "vitest";
import DatabaseIO from "./DatabaseIO";
import MockStorageProvider from "./test/MockStorageProvider";

describe("DatabaseIO: parsePinsFile", () => {
  it("should return empty array if file is empty", async () => {
    expect(DatabaseIO.parsePinsFile("")).toHaveLength(0);
  });
});

describe("DatabaseIO: getArbitraryGraphFilepath", () => {
  it("should return correct filepath in nested structure", async () => {
    expect(
      DatabaseIO.getArbitraryGraphFilepath("a/b/c/d", "filename.txt"),
    ).toBe("a/b/c/filename.txt");
  });
});

describe("DatabaseIO: graph load", () => {
  class BatchingStorageProvider extends MockStorageProvider {
    batches: string[][] = [];
    singleReads: string[] = [];

    readObjectAsString(requestPath: string): Promise<string> {
      this.singleReads.push(requestPath);
      return super.readObjectAsString(requestPath);
    }

    async readObjectsAsStrings(requestPaths: string[]): Promise<string[]> {
      this.batches.push(requestPaths);
      return Promise.all(
        requestPaths.map((path) => super.readObjectAsString(path)),
      );
    }
  }

  it("should read all notes in one call when the provider can", async () => {
    const storageProvider = new BatchingStorageProvider();
    await storageProvider.writeObject("a.subtext", "Note A\n[[b]]");
    await storageProvider.writeObject("b.subtext", "Note B");

    const io = new DatabaseIO({ storageProvider });
    const graph = await io.getGraph();

    expect(storageProvider.batches).toHaveLength(1);
    expect([...storageProvider.batches[0]].sort())
      .toEqual(["a.subtext", "b.subtext"]);
    // Only the pins file is read on its own.
    expect(storageProvider.singleReads).toEqual([".pins.neno"]);
    expect([...graph.notes.keys()].sort()).toEqual(["a", "b"]);
  });

  it("should fall back to one read per note", async () => {
    const storageProvider = new MockStorageProvider();
    await storageProvider.writeObject("a.subtext", "Note A");
    await storageProvider.writeObject("b.subtext", "Note B");

    const io = new DatabaseIO({ storageProvider });
    const graph = await io.getGraph();

    expect([...graph.notes.keys()].sort()).toEqual(["a", "b"]);
  });
});

describe("DatabaseIO: reloadPaths", () => {
  /*
    Reads every note at once, like the Android bridge, and then holds
    on to what it read until the test lets go: the window in which a
    pull can change the files behind a load that has already read them.
  */
  class GatedStorageProvider extends MockStorageProvider {
    readonly batchRead = Promise.withResolvers<void>();
    readonly release = Promise.withResolvers<void>();

    async readObjectsAsStrings(requestPaths: string[]): Promise<string[]> {
      const contents = await Promise.all(
        requestPaths.map((path) => super.readObjectAsString(path)),
      );
      this.batchRead.resolve();
      await this.release.promise;
      return contents;
    }
  }

  it("should take in a note a pull added after the load", async () => {
    const storageProvider = new MockStorageProvider();
    await storageProvider.writeObject("a.subtext", "Note A");
    const io = new DatabaseIO({ storageProvider });
    await io.getGraph();

    await storageProvider.writeObject("b.subtext", "Note B");
    await io.reloadPaths(["b.subtext"]);

    const graph = await io.getGraph();
    expect([...graph.notes.keys()].sort()).toEqual(["a", "b"]);
  });

  it("should take in a pull that lands while the graph loads", async () => {
    const storageProvider = new GatedStorageProvider();
    await storageProvider.writeObject("a.subtext", "Note A");
    const io = new DatabaseIO({ storageProvider });

    // A cold start: the first load and the first pull run side by side.
    const loading = io.getGraph();
    await storageProvider.batchRead.promise;
    await storageProvider.writeObject("b.subtext", "Note B");
    const reloading = io.reloadPaths(["b.subtext"]);
    storageProvider.release.resolve();
    await Promise.all([loading, reloading]);

    const graph = await io.getGraph();
    expect([...graph.notes.keys()].sort()).toEqual(["a", "b"]);
  });
});
