import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const { userDataHolder } = vi.hoisted(() => ({
  userDataHolder: { dir: "" },
}));

vi.mock("electron", () => ({
  app: { getPath: () => userDataHolder.dir },
}));
vi.mock("../main/core/ipc", () => ({ handle: vi.fn() }));

const { scanFonts } = await import("../main/system/fonts");

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  userDataHolder.dir = "";
});

describe("system font scanning", () => {
  it("discovers fonts nested two or more directories deep and handles symlink cycles safely", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "lumina-fonts-test-"));
    tempDirs.push(root);
    userDataHolder.dir = root;

    const nestedDir = path.join(root, "fonts", "truetype", "dejavu");
    const externalDir = path.join(root, "external-fonts");
    await mkdir(nestedDir, { recursive: true });
    await mkdir(externalDir, { recursive: true });

    const nestedFont = path.join(nestedDir, "LuminaNestedTestFont.ttf");
    const linkedFont = path.join(externalDir, "LuminaSymlinkTestFont.otf");
    await writeFile(nestedFont, Buffer.from("not-a-real-ttf"));
    await writeFile(linkedFont, Buffer.from("not-a-real-otf"));

    // Symlink to external font directory, broken symlink, and cycle back to fonts root.
    await symlink(externalDir, path.join(root, "fonts", "linked-dir"));
    await symlink(path.join(root, "missing-target"), path.join(root, "fonts", "broken-link.ttf"));
    await symlink(path.join(root, "fonts"), path.join(nestedDir, "loop"));

    const fonts = scanFonts([path.join(root, "fonts")]);
    const families = fonts.map((f) => f.family);

    expect(families).toEqual(["LuminaNestedTestFont", "LuminaSymlinkTestFont"]);
  });
});
