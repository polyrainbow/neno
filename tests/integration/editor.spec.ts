/* eslint-disable @stylistic/max-len */
import { test, expect, type ElementHandle } from "@playwright/test";

const DEMO_NOTE = `# Welcome to NENO
Paragraph block

> Quote block.
- List item
1. Numbered list item
\`\`\`
code block

\`\`\``;

const isMac = process.platform === "darwin";
const isKDEPlasma = process.env.DESKTOP_SESSION === "plasma";

const KEY_COMBINATIONS = {
  MOVE_CURSOR_TO_BEGINNING_OF_LINE: isMac
    ? "Meta+ArrowLeft"
    : isKDEPlasma
      ? "Home" // https://docs.kde.org/stable5/en/kate/katepart/keybindings.html
      : "Control+ArrowLeft",
  MOVE_CURSOR_TO_END_OF_LINE: isMac
    ? "Meta+ArrowRight"
    : isKDEPlasma
      ? "End"
      : "Control+ArrowRight",
  SELECT_ALL: isMac ? "Meta+A" : "Control+A",
  COPY: isMac ? "Meta+KeyC" : "Control+KeyC",
  PASTE: isMac ? "Meta+KeyV" : "Control+KeyV",
  /*
    The combinations above are the browser's own editing commands, which
    follow the real OS. App shortcuts follow the platform the page reports,
    and the "Desktop Chrome" device reports Windows everywhere.
  */
  SAVE: "Control+KeyS",
};

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("img[alt='NENO logo']");
  await page.keyboard.press("Control+.");
  await page.waitForSelector("#browser-storage-load-button");
  await page.click("#browser-storage-load-button");
  await page.getByText("No notes found").waitFor();
  await page.getByAltText("No notes found").waitFor();
});

test.describe("Editor view", () => {
  test("should show newly created note list item", async ({ page }) => {
    page.emulateMedia({ colorScheme: "dark" });
    await page.keyboard.type(DEMO_NOTE);
    await page.click("#button_save");
    await page.getByLabel("No unsaved changes").waitFor();
    const noteListItemLocator = page.locator(
      ".sidebar .note-list .note-list-item",
    );
    await expect(noteListItemLocator).toHaveCount(1);

    const noteListItemTitleLocator = noteListItemLocator.locator(".title");
    const title = await noteListItemTitleLocator.innerText();
    expect(title).toBe("Welcome to NENO");
  });

  test("should highlight sigils of a note opened from the list", async ({ page }) => {
    await page.keyboard.type("# Heading\ntext");
    await page.click("#button_save");
    await page.getByLabel("No unsaved changes").waitFor();
    await page.click("#button_new");
    await expect(page.locator("[data-lexical-editor] .s-heading"))
      .toHaveCount(0);
    await page.click(".sidebar .note-list .note-list-item");
    await expect(page.locator("[data-lexical-editor] .s-heading"))
      .toHaveCount(1);

    const highlighted = await page.evaluate(() => {
      // @ts-ignore — CSS Custom Highlight API not in current lib.dom.d.ts
      const highlight = CSS.highlights.get("heading-block-sigil");
      return Array.from(highlight as Iterable<Range>, (r) => r.toString());
    });
    expect(highlighted).toEqual(["#"]);
  });

  test("should have correct number of editor paragraphs", async ({ page }) => {
    page.emulateMedia({ colorScheme: "dark" });
    await page.keyboard.type(DEMO_NOTE);
    await page.click("#button_save");
    await page.getByLabel("No unsaved changes").waitFor();
    const editorParagraphs = page.locator(
      "div[data-lexical-editor] .editor-paragraph",
    );
    await expect(editorParagraphs).toHaveCount(10);
  });

  test("slug bar should show correct value", async ({ page }) => {
    page.emulateMedia({ colorScheme: "dark" });
    await page.keyboard.type(DEMO_NOTE);
    await page.click("#button_save");
    await page.getByLabel("No unsaved changes").waitFor();
    const slugElement = page.locator(".slug-line .note-slug");
    await expect(slugElement).toHaveValue("welcome-to-neno");
  });

  test("editor paragraphs should have correct types", async ({ page }) => {
    await page.keyboard.type(DEMO_NOTE);
    await page.click("#button_save");
    await page.getByLabel("No unsaved changes").waitFor();
    const editorParagraphs = await page.locator(
      "div[data-lexical-editor] .editor-paragraph",
    ).all();
    const classes = await Promise.all(
      editorParagraphs.map((p) => p.getAttribute("class")),
    );
    expect(classes[0]).toBe("editor-paragraph s-heading");
    expect(classes[1]).toBe("editor-paragraph");
    expect(classes[2]).toBe("editor-paragraph");
    expect(classes[3]).toBe("editor-paragraph quote-block");
    expect(classes[4]).toBe("editor-paragraph list-item");
    expect(classes[5]).toBe("editor-paragraph");
    expect(classes[6]).toBe("editor-paragraph code-block");
    expect(classes[7]).toBe("editor-paragraph code-block");
    expect(classes[8]).toBe("editor-paragraph code-block");
    expect(classes[9]).toBe("editor-paragraph code-block");
  });

  test(
    "two slashlinks in one paragraph should be correctly linked",
    async ({ page }) => {
      await page.keyboard.type("Two /link-1 and /link-2");
      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      const paragraphChildren = (await page.$$(
        "div[data-lexical-editor] .editor-paragraph > *",
      ))!;

      const nodeNames = await Promise.all(
        paragraphChildren.map((p) => p.evaluate((node) => node.nodeName)),
      );

      expect(nodeNames[0]).toBe("SPAN");
      expect(nodeNames[1]).toBe("A");
      expect(await paragraphChildren[1].innerText()).toBe("/link-1");
      expect(nodeNames[2]).toBe("SPAN");
      expect(nodeNames[3]).toBe("A");
      expect(await paragraphChildren[3].innerText()).toBe("/link-2");
    },
  );

  test(
    "slashlink with combining diacritic mark should be correctly linked",
    async ({ page }) => {
      await page.keyboard.type("/ö.txt"); // ö with combining diacritic mark
      const paragraphChildren = (await page.$$(
        "div[data-lexical-editor] .editor-paragraph > *",
      ))!;

      const nodeNames = await Promise.all(
        paragraphChildren.map((p) => p.evaluate((node) => node.nodeName)),
      );

      expect(nodeNames[0]).toBe("A");
      expect(await paragraphChildren[0].innerText()).toBe("/ö.txt");
    },
  );

  test(
    "backspace at the beginning of a heading should remove heading block",
    async ({ page }) => {
      await page.keyboard.type("test\n# heading");
      await page.keyboard.press(
        KEY_COMBINATIONS.MOVE_CURSOR_TO_BEGINNING_OF_LINE,
        { delay: 100 },
      );
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Space", { delay: 100 });

      const paragraph = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );
      const nodeName = await paragraph.evaluate((node) => node.nodeName);

      expect(await paragraph.innerText()).toBe("test # heading");
      expect(nodeName).toBe("P");
      expect(await paragraph.getAttribute("class"))
        .toBe("editor-paragraph");
    },
  );

  test(
    "clicking on note list item link indicator should insert wikilink to this note at current editor selection",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();
      await editor.pressSequentially("Note 1", { delay: 100 });
      await page.click("#button_save", { delay: 100 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 100 });

      await expect(editor).toBeFocused();

      await editor.pressSequentially("Foo bar baz", { delay: 100 });

      /*
        When pressing the same key (combination) multiple times, we should
        add a delay, so the browser will recognize all of them as a separate
        key press events.
        See also
        https://stackoverflow.com/questions/75284988/how-to-avoid-that-playwright-ignore-multiple-key-press
      */

      // move cursor to "Foo bar| baz"
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });

      // select "bar"
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });

      await page.click(
        ".note-list-item-linked-notes-indicator",
        { delay: 100 },
      );

      const paragraph = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
        {
          hasText: "Foo [[Note 1]] baz",
        },
      );

      await paragraph.waitFor();

      await expect(paragraph).toHaveText(/^Foo \[\[Note 1\]\] baz$/);
      await expect(paragraph).toHaveClass("editor-paragraph");

      const paragraphChildren = page.locator(
        "div[data-lexical-editor] .editor-paragraph > *",
      );

      await expect(paragraphChildren.nth(0)).toHaveText(/^Foo $/, {
        useInnerText: true,
      });

      await expect(paragraphChildren.nth(1)).toHaveText(/^\[\[$/, {
        useInnerText: true,
      });
      await expect(paragraphChildren.nth(1))
        .toHaveClass("wikilink-punctuation");

      await expect(paragraphChildren.nth(2)).toHaveText(/^Note 1$/, {
        useInnerText: true,
      });
      await expect(paragraphChildren.nth(2))
        .toHaveClass("wikilink-content available");

      await expect(paragraphChildren.nth(3)).toHaveText(/^\]\]$/, {
        useInnerText: true,
      });
      await expect(paragraphChildren.nth(3))
        .toHaveClass("wikilink-punctuation");

      await expect(paragraphChildren.nth(4)).toHaveText(/^ baz$/, {
        useInnerText: true,
      });
    },
  );

  test(
    "recognize wikilinks next to each other without space in between",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await editor.pressSequentially(
        "[[Link 1]][[Link 2]][[Link 3]]",
        { delay: 100 },
      );

      const paragraphChildren = (await page.$$(
        "div[data-lexical-editor] .editor-paragraph > *",
      ))!;

      expect(await paragraphChildren[0].innerText()).toBe("[[");
      expect(await paragraphChildren[0].getAttribute("class"))
        .toBe("wikilink-punctuation");
      expect(await paragraphChildren[1].innerText()).toBe("Link 1");
      expect(await paragraphChildren[1].getAttribute("class"))
        .toBe("wikilink-content unavailable");
      expect(await paragraphChildren[2].innerText()).toBe("]]");
      expect(await paragraphChildren[2].getAttribute("class"))
        .toBe("wikilink-punctuation");

      expect(await paragraphChildren[3].innerText()).toBe("[[");
      expect(await paragraphChildren[3].getAttribute("class"))
        .toBe("wikilink-punctuation");
      expect(await paragraphChildren[4].innerText()).toBe("Link 2");
      expect(await paragraphChildren[4].getAttribute("class"))
        .toBe("wikilink-content unavailable");
      expect(await paragraphChildren[5].innerText()).toBe("]]");
      expect(await paragraphChildren[5].getAttribute("class"))
        .toBe("wikilink-punctuation");

      expect(await paragraphChildren[6].innerText()).toBe("[[");
      expect(await paragraphChildren[6].getAttribute("class"))
        .toBe("wikilink-punctuation");
      expect(await paragraphChildren[7].innerText()).toBe("Link 3");
      expect(await paragraphChildren[7].getAttribute("class"))
        .toBe("wikilink-content unavailable");
      expect(await paragraphChildren[8].innerText()).toBe("]]");
      expect(await paragraphChildren[8].getAttribute("class"))
        .toBe("wikilink-punctuation");
    },
  );

  test(
    "wikilinks should be restored after note navigation",
    async ({ page }) => {
      await page.keyboard.type("[[Link 1]][[Link 2]][[Link 3]]");

      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new");
      await page.click(".note-list .note-list-item");

      const paragraph = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );
      // Wait for Lexical to finish rendering wikilink spans before
      // snapshotting children (page.$$ / .all() do not auto-wait).
      await expect(
        paragraph.locator(".wikilink-punctuation"),
      ).toHaveCount(6);

      const paragraphChildren
        = await paragraph.locator("> *").all();

      expect(await paragraphChildren[0].innerText()).toBe("[[");
      expect(await paragraphChildren[0].getAttribute("class"))
        .toBe("wikilink-punctuation");
      expect(await paragraphChildren[1].innerText()).toBe("Link 1");
      expect(await paragraphChildren[1].getAttribute("class"))
        .toBe("wikilink-content unavailable");
      expect(await paragraphChildren[2].innerText()).toBe("]]");
      expect(await paragraphChildren[2].getAttribute("class"))
        .toBe("wikilink-punctuation");

      expect(await paragraphChildren[3].innerText()).toBe("[[");
      expect(await paragraphChildren[3].getAttribute("class"))
        .toBe("wikilink-punctuation");
      expect(await paragraphChildren[4].innerText()).toBe("Link 2");
      expect(await paragraphChildren[4].getAttribute("class"))
        .toBe("wikilink-content unavailable");
      expect(await paragraphChildren[5].innerText()).toBe("]]");
      expect(await paragraphChildren[5].getAttribute("class"))
        .toBe("wikilink-punctuation");

      expect(await paragraphChildren[6].innerText()).toBe("[[");
      expect(await paragraphChildren[6].getAttribute("class"))
        .toBe("wikilink-punctuation");
      expect(await paragraphChildren[7].innerText()).toBe("Link 3");
      expect(await paragraphChildren[7].getAttribute("class"))
        .toBe("wikilink-content unavailable");
      expect(await paragraphChildren[8].innerText()).toBe("]]");
      expect(await paragraphChildren[8].getAttribute("class"))
        .toBe("wikilink-punctuation");
    },
  );

  test(
    "transclusion should appear/disappear after adding/removing slashlink inside text block",
    async ({ page }) => {
      await page.keyboard.type("test /link");


      const transclusionSlug = page.locator(
        "div[data-lexical-editor] .transclusion .slug",
      );

      expect(await transclusionSlug.innerText()).toBe("/link");

      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const transclusionElement = page.locator(
        "div[data-lexical-editor] .transclusion",
      );

      await expect(transclusionElement).not.toBeAttached();
    },
  );

  test(
    "transclusion should appear/disappear after adding/removing slashlink inside unordered list item",
    async ({ page }) => {
      await page.keyboard.type("- test /link");

      const transclusionSlug = await page.locator(
        "div[data-lexical-editor] .transclusion .slug",
      );

      expect(await transclusionSlug.innerText()).toBe("/link");

      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const transclusionElement = page.locator(
        "div[data-lexical-editor] .transclusion",
      );

      await expect(transclusionElement).not.toBeAttached();
    },
  );

  test(
    "transclusion should appear/disappear after adding/removing slashlink inside heading block",
    async ({ page }) => {
      await page.keyboard.type("# test /link");

      const transclusionSlug = await page.locator(
        "div[data-lexical-editor] .transclusion .slug",
      );

      expect(await transclusionSlug.innerText()).toBe("/link");

      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const transclusionElement = page.locator(
        "div[data-lexical-editor] .transclusion",
      );

      await expect(transclusionElement).not.toBeAttached();
    },
  );

  test(
    "transclusions should be refreshed after removing space between two slashlinks",
    async ({ page }) => {
      await page.keyboard.type("/1 /2");

      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const paragraphChildren = (await page.$$(
        "div[data-lexical-editor] .editor-paragraph > *",
      ))!;

      // make sure "/1/2" is one slashlink node
      expect(await paragraphChildren[0].innerText()).toBe("/1/2");

      const transclusionSlug = (await page.$(
        "div[data-lexical-editor] .transclusion .slug",
      ))!;

      expect(await transclusionSlug.innerText()).toBe("/1/2");
    },
  );

  test(
    "selecting already active note should not trigger confirm discarding changes dialog",
    async ({ page }) => {
      await page.keyboard.type("note");
      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("div[data-lexical-editor]");
      await page.keyboard.type("more text");
      await page.click(".note-list .note-list-item");

      const dialog = await page.$("dialog");
      expect(dialog).toBeNull();
    },
  );

  test(
    "selecting already active pin should not trigger confirm discarding changes dialog",
    async ({ page }) => {
      await page.keyboard.type("note");
      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_pin");
      await page.click("div[data-lexical-editor]");
      await page.keyboard.type("more text");
      await page.click(".pinned-note");

      const dialog = await page.$("dialog");
      expect(dialog).toBeNull();
    },
  );

  test(
    "clicking on a backlink's 'Link to this' should add a wikilink to the editor",
    async ({ page }) => {
      await page.keyboard.type("Note 1\nwith link to [[Note 2]]");
      await page.click("#button_save"); // save as "note-1"
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new");

      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();

      await editor.pressSequentially("Note 2\nwith link to ");
      await page.click("#button_save"); // save as "note-2"
      await page.getByLabel("No unsaved changes").waitFor();

      const linkToThisButton = page.locator(
        ".note-backlinks .note-list-item-linked-notes-indicator",
      );
      await linkToThisButton.waitFor();
      await linkToThisButton.click();

      const paragraph = page.locator(
        "div[data-lexical-editor] .editor-paragraph:nth-child(2)",
      );
      await paragraph.waitFor();
      expect(await paragraph.innerText()).toBe("with link to [[Note 1]]");
    },
  );

  test(
    "enable URLs with hashbangs in the editor",
    async ({ page }) => {
      await page.keyboard.type("http://example.com/page#!hashbang");

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(
        "http://example.com/page#!hashbang",
      );
    },
  );


  test(
    "enable URLs with curly and square brackets in the editor",
    async ({ page }) => {
      await page.keyboard.type(
        "https://example.org/changesets/123?filters={%22uids%22:[{%22label%22:%22%22,%22value%22:%22%22}],%22date__gte%22:[{%22label%22:%22%22,%22value%22:%22%22}]}",
      );

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(
        "https://example.org/changesets/123?filters={%22uids%22:[{%22label%22:%22%22,%22value%22:%22%22}],%22date__gte%22:[{%22label%22:%22%22,%22value%22:%22%22}]}",
      );
    },
  );


  test(
    "enable URLs with asterisks in path in the editor",
    async ({ page }) => {
      await page.keyboard.type(
        "https://example.org/foo*bar*baz",
      );

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(
        "https://example.org/foo*bar*baz",
      );
    },
  );


  test(
    "enable localhost URLs in the editor",
    async ({ page }) => {
      await page.keyboard.type("http://localhost:8080/page");

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(
        "http://localhost:8080/page",
      );
    },
  );


  test(
    "enable URLs with semicolons in the editor",
    async ({ page }) => {
      await page.keyboard.type("http://example.com/page;1");

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(
        "http://example.com/page;1",
      );
    },
  );

  test(
    "enable complex URLs with apostrophes in the editor",
    async ({ page }) => {
      const URL = "https://example.com/#:~:text=But%20as%20Hannah%20Arendt%20observes,nature'%E2%80%9D%20(469).";
      await page.keyboard.type(URL);

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(URL);
    },
  );

  test(
    "enable URLs with dollar signs",
    async ({ page }) => {
      const URL = "https://example.com/#a$b";
      await page.keyboard.type(URL);

      const link = page.locator("div[data-lexical-editor] .editor-paragraph a");

      expect(await link.getAttribute("href")).toBe(URL);
    },
  );

  test(
    "select all command works with URL",
    async ({ page }) => {
      await page.keyboard.type("http://example.com");
      await page.waitForTimeout(100);
      await page.keyboard.press(KEY_COMBINATIONS.SELECT_ALL, { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const paragraphs = (
        await page.$$("div[data-lexical-editor] .editor-paragraph")
      ) as ElementHandle<HTMLElement>[];

      expect(paragraphs.length).toBe(1);
      expect((await paragraphs[0].innerText()).trim()).toBe("");
    },
  );

  test(
    "select all command works",
    async ({ page }) => {
      await page.keyboard.type("# block 1\n- block 2\nblock 3");
      await page.keyboard.press(KEY_COMBINATIONS.SELECT_ALL, { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const paragraphs = (
        await page.$$("div[data-lexical-editor] .editor-paragraph")
      ) as ElementHandle<HTMLElement>[];

      expect(paragraphs.length).toBe(1);
      expect((await paragraphs[0].innerText()).trim()).toBe("");
    },
  );

  test(
    "remove wikilink opening punctuation at once should remove the whole wikilink",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();
      await editor.pressSequentially("[[link]]");
      await page.keyboard.press(
        KEY_COMBINATIONS.MOVE_CURSOR_TO_BEGINNING_OF_LINE,
        { delay: 100 },
      );
      await page.keyboard.press("Shift+ArrowRight", { delay: 100 });
      await page.keyboard.press("Shift+ArrowRight", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      const paragraphChildren = await page.locator(
        "div[data-lexical-editor] .editor-paragraph > *",
      ).all();

      expect(paragraphChildren.length).toBe(1);
      expect(await paragraphChildren[0].innerText()).toBe("link]]");
      // expect node to be a text node
      expect(await paragraphChildren[0].getAttribute("class")).toBe(null);
    },
  );

  test(
    "remove wikilink closing punctuation with some content should remove the whole wikilink",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();
      await editor.pressSequentially("[[link]]");
      await page.keyboard.press(
        "Shift+ArrowLeft",
        { delay: 100 },
      );
      await page.keyboard.press(
        "Shift+ArrowLeft",
        { delay: 100 },
      );
      await page.keyboard.press(
        "Shift+ArrowLeft",
        { delay: 100 },
      );
      await page.keyboard.press(
        "Shift+ArrowLeft",
        { delay: 100 },
      );
      await page.keyboard.press("Backspace", { delay: 100 });

      const paragraphChildren = await page.locator(
        "div[data-lexical-editor] .editor-paragraph > *",
      ).all();

      expect(paragraphChildren.length).toBe(1);
      expect(await paragraphChildren[0].innerText()).toBe("[[li");
      // expect node to be a text node
      expect(await paragraphChildren[0].getAttribute("class")).toBe(null);
    },
  );

  test("should delete notes", async ({ page }) => {
    await page.keyboard.type(DEMO_NOTE);
    await page.click("#button_save");
    await page.getByLabel("No unsaved changes").waitFor();
    const noteListItems = await page.locator(
      ".sidebar .note-list .note-list-item",
    );
    await expect(noteListItems).toHaveCount(1);
    const titleLocator = await noteListItems.locator(".title");
    const title = await titleLocator.innerText();
    expect(title).toBe("Welcome to NENO");

    await page.click("#button_remove");
    const removeNoteButton = page.getByRole("dialog").getByText("Remove note");
    await removeNoteButton.click();

    await expect(noteListItems).toHaveCount(0);
  });

  test(
    "newline should be correctly created after URL in list item",
    async ({ page }) => {
      await page.keyboard.type("- http://example.com");
      await page.keyboard.press("Enter");

      const paragraphs = (
        await page.$$("div[data-lexical-editor] .editor-paragraph")
      ) as ElementHandle<HTMLElement>[];

      expect(paragraphs.length).toBe(2);
      expect((await paragraphs[0].innerText()).trim())
        .toBe("- http://example.com");
      expect((await paragraphs[1].innerText()).trim()).toBe("");
    },
  );

  // Fix for https://github.com/facebook/lexical/issues/5882
  test(
    "newline should be correctly created when pressing enter within URL",
    async ({ page }) => {
      await page.keyboard.type("http://example.com", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("Enter", { delay: 100 });

      const paragraphs = await page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      ).all();

      expect(paragraphs).toHaveLength(2);
      expect((await paragraphs[0].innerText()).trim())
        .toBe("http://example.co");
      expect((await paragraphs[1].innerText()).trim()).toBe("m");
    },
  );


  test(
    "Click on red wikilink should create new note with content of wikilink",
    async ({ page }) => {
      await page.keyboard.type("A note with a [[Link to a non-existing note]]");
      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      await page.locator("span")
        .filter({ hasText: "Link to a non-existing note" })
        .click();

      const slugElement = page.locator(".slug-line .note-slug");
      await expect(slugElement).toHaveValue("link-to-a-non-existing-note");

      const paragraphs = await page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      ).all();

      expect(paragraphs).toHaveLength(1);
      expect((await paragraphs[0].innerText()).trim()).toBe(
        "Link to a non-existing note",
      );
    },
  );


  test(
    "Cancel discarding changes should not overwrite current location",
    async ({ page }) => {
      await page.keyboard.type("A note");
      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      await page.getByRole("textbox").nth(1).focus();
      await page.keyboard.type(" edited", { delay: 60 });
      await page.click("#button_new");
      await page.getByRole("button", { name: "Cancel" }).click();
      expect(page.url().endsWith("a-note")).toBe(true);
    },
  );


  test(
    "Dragging & dropping pin to editor should insert Wikilink with note title",
    async ({ page }) => {
      await page.keyboard.type("A note");
      await page.click("#button_save");
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_pin");
      await page.click("#button_new");
      await page.locator(".pinned-note").hover();
      await page.mouse.down();
      const editor = page.getByRole("textbox").nth(1);
      await editor.hover();
      await page.mouse.up();
      expect(await editor.textContent()).toBe("[[A note]]");
    },
  );


  test(
    "Wikilink availability should update on linktext change",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();

      await editor.pressSequentially("A note", { delay: 100 });
      await page.click("#button_save", { delay: 100 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 100 });

      await expect(editor).toBeFocused();
      await expect(editor).toHaveText("");
      await editor.pressSequentially("[[A not]]", { delay: 100 });

      const wikilinkContentNode = page.locator(
        "div[data-lexical-editor] .editor-paragraph > *",
      ).nth(1);

      await wikilinkContentNode.waitFor();

      await expect(wikilinkContentNode).toHaveClass(
        "wikilink-content unavailable",
      );

      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.type("e", { delay: 100 });
      await expect(wikilinkContentNode).toHaveClass(
        "wikilink-content available",
      );

      await page.keyboard.press("Backspace", { delay: 100 });
      await expect(wikilinkContentNode).toHaveClass(
        "wikilink-content unavailable",
      );
    },
  );


  test(
    "Note Search Result Selection: Pressing arrow up should select last note",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();

      await editor.pressSequentially("foo1", { delay: 400 });
      await page.click("#button_save", { delay: 400 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 400 });

      await expect(editor).toBeFocused();

      await editor.pressSequentially("foo2", { delay: 400 });
      await page.click("#button_save", { delay: 400 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 400 });

      await expect(editor).toBeFocused();

      await editor.pressSequentially("foo3", { delay: 400 });
      await page.click("#button_save", { delay: 400 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 400 });

      await expect(editor).toBeFocused();

      await editor.pressSequentially("foo4", { delay: 400 });
      await page.click("#button_save", { delay: 400 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 400 });

      await expect(editor).toBeFocused();

      const searchInput = page.locator("#search-input");
      await searchInput.focus();
      await searchInput.pressSequentially("foo", { delay: 400 });
      await page.locator(".note-list-item").nth(3).waitFor();
      await page.keyboard.press("ArrowUp", { delay: 400 });

      const lastNote = page.locator(".note-list-item").nth(3);
      await expect(lastNote).toHaveClass("note-list-item selected linkable");
    },
  );


  /*
    Test disabled because dead keys are not testable:
    https://github.com/microsoft/playwright/issues/7396#issuecomment-2098305274
  test(
    "Pressing dead key and letter to create umlaut should work inside Wikilink",
    async ({ page }) => {
      await page.keyboard.type("[[Wikilink]]", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("Alt+u", { delay: 100 });
      await page.keyboard.press("u", { delay: 100 });

      const editor = page.getByRole("textbox").nth(1);
      expect(await editor.textContent()).toBe("[[Wikiülink]]");
    },
  );
  */

  /*
    Test disabled because dead keys are not testable:
    https://github.com/microsoft/playwright/issues/7396#issuecomment-2098305274
  test(
    "Pressing dead key and letter to create umlaut should work inside Wikilink",
    async ({ page }) => {
      await page.keyboard.type("[[Wikilink]]", { delay: 100 });
      await page.keyboard.press("Alt+u", { delay: 100 });
      await page.keyboard.press("u", { delay: 100 });

      const editor = page.getByRole("textbox").nth(1);
      expect(await editor.textContent()).toBe("[[Wikilink]]ü");
    },
  );
  */

  test(
    "copying and pasting multiline text should work",
    async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.keyboard.type("1", { delay: 100 });
      await page.keyboard.press("Enter", { delay: 100 });
      await page.keyboard.type("2", { delay: 100 });
      await page.keyboard.press("Enter", { delay: 100 });
      await page.keyboard.type("3", { delay: 100 });
      await page.keyboard.press("Enter", { delay: 100 });
      await page.keyboard.type("4", { delay: 100 });

      // select 3 and 4
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });
      await page.keyboard.press("Shift+ArrowUp", { delay: 100 });

      // copy
      await page.keyboard.press(
        KEY_COMBINATIONS.COPY, { delay: 100 },
      );

      const clipboardText1 = await page.evaluate(
        "navigator.clipboard.readText()",
      );
      expect(clipboardText1).toBe("3\n4");

      // move cursor to end of line 2
      await page.keyboard.press("ArrowUp", { delay: 100 });
      await page.keyboard.press("ArrowRight", { delay: 100 });

      // select 1 and 2
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });
      await page.keyboard.press("Shift+ArrowUp", { delay: 100 });

      // paste
      await page.keyboard.press(
        KEY_COMBINATIONS.PASTE, { delay: 100 },
      );

      await page.waitForTimeout(100);

      const paragraphs = (await page.$$(
        "div[data-lexical-editor] .editor-paragraph",
      ))!;

      expect((await paragraphs[0].innerText()).trim()).toBe("3");
      expect((await paragraphs[1].innerText()).trim()).toBe("4");
    },
  );


  test(
    "wikilink should not be created inside code block node",
    async ({ page }) => {
      await page.keyboard.type("```");
      await page.keyboard.press("Enter", { delay: 100 });
      await page.keyboard.type("[[link]]", { delay: 100 });

      const codeBlock = await page.locator(
        "div[data-lexical-editor] .editor-paragraph:nth-child(2) > *",
      ).all();

      // expect node to be a text node
      expect(await codeBlock[0].getAttribute("class")).toBe(null);
      expect(await codeBlock[0].textContent()).toBe("[[link]]");

      await page.keyboard.press("ArrowUp", { delay: 100 });
      await page.keyboard.press("Backspace", { delay: 100 });

      // now wikilink should have been created, because code block has been removed

      expect(await codeBlock[0].getAttribute("class")).toBe("wikilink-punctuation");
      expect(await codeBlock[0].textContent()).toBe("[[");

      // re-create code block
      await page.keyboard.type("`");

      // expect node to be a simple text node again
      expect(await codeBlock[0].getAttribute("class")).toBe(null);
      expect(await codeBlock[0].textContent()).toBe("[[link]]");
    },
  );

  test(
    "List item sigil and content nodes should be created properly",
    async ({ page }) => {
      await page.keyboard.type(`-no list item
- list item 1
-     li2
- 
- `);

      const editorParagraphsLocator = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphsLocator).toHaveCount(5);

      const editorParagraphs = await editorParagraphsLocator.all();

      // Line 1
      expect(await editorParagraphs[0].getAttribute("class"))
        .toBe("editor-paragraph");

      // Line 2
      const paragraph1 = editorParagraphs[1];
      const className1 = await paragraph1.getAttribute("class");
      expect(className1).toBe("editor-paragraph list-item");
      const children1 = await paragraph1.locator(">*").all();
      expect(await children1[0].getAttribute("class"))
        .toBe("list-item-sigil");
      expect(await children1[1].getAttribute("class"))
        .toBe("list-item-content");

      // Line 3
      const paragraph2 = editorParagraphs[2];
      const className2 = await paragraph2.getAttribute("class");
      expect(className2).toBe("editor-paragraph list-item");
      const children2 = await paragraph2.locator(">*").all();
      expect(await children2[0].getAttribute("class"))
        .toBe("list-item-sigil");
      expect(await children2[1].getAttribute("class"))
        .toBe("list-item-content");

      // Line 4
      const paragraph3 = editorParagraphs[3];
      const className3 = await paragraph3.getAttribute("class");
      expect(className3).toBe("editor-paragraph list-item");
      const children3 = await paragraph3.locator(">*").all();
      expect(await children3[0].getAttribute("class"))
        .toBe("list-item-sigil");
      expect(await children3[1].getAttribute("class"))
        .toBe("list-item-content");

      // Line 5
      const paragraph4 = editorParagraphs[4];
      const className4 = await paragraph4.getAttribute("class");
      expect(className4).toBe("editor-paragraph list-item");
      const children4 = await paragraph4.locator(">*").all();
      expect(await children4[0].getAttribute("class"))
        .toBe("list-item-sigil");
      expect(await children4[1].getAttribute("class"))
        .toBe("list-item-content");

    },
  );


  test(
    "Two list item nodes should properly collapse into one",
    async ({ page }) => {
      await page.keyboard.type(`- li1
- li2`);

      await page.keyboard.press("ArrowUp", { delay: 100 });
      await page.keyboard.press(
        KEY_COMBINATIONS.MOVE_CURSOR_TO_END_OF_LINE,
        { delay: 100 },
      );
      await page.keyboard.press("Delete", { delay: 100 });

      const editorParagraphsLocator = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphsLocator).toHaveCount(1);

      const paragraph = await editorParagraphsLocator.nth(0);

      // Line 1
      expect(await paragraph.getAttribute("class"))
        .toBe("editor-paragraph list-item");

      const children = await paragraph.locator(">*").all();
      expect(children).toHaveLength(2);
      expect(await children[0].getAttribute("class"))
        .toBe("list-item-sigil");
      expect(await children[1].getAttribute("class"))
        .toBe("list-item-content");
      expect(await children[1].innerText()).toBe("li1- li2");
    },
  );


  test(
    "Deleting the selected list item sigil should remove it",
    async ({ page }) => {
      await page.keyboard.type("- foo");

      const sigil = page.locator(".list-item-sigil");
      const box = await sigil.boundingBox();
      if (!box) throw new Error("List item sigil not rendered");
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + 1, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 0.5, y, { steps: 5 });
      await page.mouse.up();
      await page.keyboard.press("Backspace", { delay: 100 });

      const editorParagraphsLocator = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphsLocator).toHaveCount(1);
      const paragraph = editorParagraphsLocator.nth(0);
      await expect(paragraph).toHaveText("foo");
      await expect(paragraph).toHaveClass("editor-paragraph");

      await page.keyboard.type("x");
      await expect(paragraph).toHaveText("xfoo");
    },
  );


  // Testing this bugfix:
  // https://github.com/facebook/lexical/issues/7789
  // https://github.com/facebook/lexical/pull/7794
  test(
    "Insertion at start of paragraph works correctly",
    async ({ page }) => {
      await page.keyboard.type(`foo

bar`);

      await page.keyboard.press("ArrowUp", { delay: 100 });
      await page.keyboard.press("Delete", { delay: 100 });
      await page.keyboard.type("x", { delay: 100 });

      const editorParagraphsLocator = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphsLocator).toHaveCount(2);
      const paragraph2 = await editorParagraphsLocator.nth(1);
      await expect(paragraph2).toHaveText("xbar");
    },
  );

  test(
    "discarding unsaved note should empty editor",
    async ({ page }) => {
      await page.keyboard.type(DEMO_NOTE);
      await page.click("#button_new");
      await page.getByText("Discard changes").click();

      const editorParagraphsLocator = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphsLocator).toHaveCount(1);
      await expect(editorParagraphsLocator).toBeEmpty();
    },
  );


  test(
    "editor should keep focus after saving with key combination",
    async ({ page }) => {
      await page.keyboard.type("foo");
      await page.keyboard.press(KEY_COMBINATIONS.SAVE);
      await page.keyboard.type("bar");

      const editorParagraphsLocator = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphsLocator).toHaveText("foobar");
      // The note has really been saved.
      await expect(page).toHaveURL(/\/note\/foo$/);
    },
  );

  test(
    "Inserting line break in list item should break text correctly",
    async ({ page }) => {
      const editor = page.locator("div[data-lexical-editor]");
      await expect(editor).toBeFocused();
      await editor.pressSequentially("- foobar", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("Enter", { delay: 100 });

      const editorParagraphs = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphs.nth(0)).toHaveText("- foo");
      await expect(editorParagraphs.nth(1)).toHaveText("bar");
    },
  );

  test(
    "Selection should be correct after adding line break at start of list item",
    async ({ page }) => {
      await page.keyboard.type("- 1", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("Enter", { delay: 100 });
      await page.keyboard.type("a", { delay: 100 });

      const editorParagraphs = page.locator(
        "div[data-lexical-editor] .editor-paragraph",
      );

      await expect(editorParagraphs.nth(0)).toHaveText("");
      await expect(editorParagraphs.nth(1)).toHaveText("a- 1");
    },
  );


  test(
    "backticks should have precedence over asterisks on initial note load",
    async ({ page }) => {
      await page.keyboard.type(
        "Precedence test\n`http://*.example.com` and `http://*.example.com`",
      );
      await page.click("#button_save", { delay: 100 });
      await page.getByLabel("No unsaved changes").waitFor();
      const noteListItemLocator = page.locator(
        ".note-list-item",
        { hasText: "Precedence test" },
      );
      await noteListItemLocator.waitFor();
      await page.click("#button_new", { delay: 100 });
      await noteListItemLocator.click();

      const paragraph = page.locator(
        "div[data-lexical-editor] .editor-paragraph:nth-child(2)",
      );

      // Wait for inline-code spans to be rendered before asserting
      await expect(paragraph.locator(".inline-code")).toHaveCount(2);

      const nodes = await paragraph.locator("> *").all();

      expect(await nodes[0].getAttribute("class")).toBe("inline-code");
      expect(await nodes[0].textContent()).toBe("`http://*.example.com`");

      expect(await nodes[1].getAttribute("class")).toBe(null);
      expect(await nodes[1].textContent()).toBe(" and ");

      expect(await nodes[2].getAttribute("class")).toBe("inline-code");
      expect(await nodes[2].textContent()).toBe("`http://*.example.com`");
    },
  );

  test("text starting with www should not become a link", async ({ page }) => {
    await page.keyboard.type("www.example.com");

    const onlyParagraphChild = await page.locator(
      "div[data-lexical-editor] .editor-paragraph > *",
    );

    await expect(onlyParagraphChild).not.toHaveAttribute("href");
    await expect(onlyParagraphChild).toHaveText("www.example.com");
  });

  test(
    "opening a random note should create one history entry",
    async ({ page }) => {
      await page.keyboard.type("Note 1");
      await page.click("#button_save"); // save as "note-1"
      await page.getByLabel("No unsaved changes").waitFor();

      await page.click("#button_random-note");
      await page.click("#button_random-note");
      await page.click("#button_random-note");

      // history length should be 6 now:
      // start, new, note-1, random, random, random

      const result = await page.evaluate(() => {
        return navigation.entries().map(e => e.url);
      });
      expect(result.length).toBe(6);
    },
  );

  test(
    "loading a note with a list item that contains a slashlink should have one transclusion",
    async ({ page }) => {
      await page.keyboard.type("- test /link");
      await page.click("#button_save", { delay: 100 });
      await page.getByLabel("No unsaved changes").waitFor();
      await page.click("#button_new", { delay: 100 });
      await page.locator(".note-list-item").click();

      const transclusionWrapperLocator = (await page.locator(
        ".transclusion-wrapper",
      ))!;

      await expect(transclusionWrapperLocator).toHaveCount(1);
    },
  );

  test(
    "cursor should be at correct position after removing space after list item sigil",
    async ({ page }) => {
      await page.keyboard.type("- ");
      await page.keyboard.press("Backspace");

      // expect caret position to be 1
      const selection = await page.evaluate(() => {
        const selection = window.getSelection();
        return selection ? selection.anchorOffset : null;
      });

      expect(selection).toBe(1);
    },
  );

  test(
    "copy and paste selected list item should work correctly",
    async ({ page }) => {

      await page.keyboard.type("- a", { delay: 100 });
      // select the whole line
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });
      await page.keyboard.press("Shift+ArrowLeft", { delay: 100 });

      // Dispatch synthetic copy then paste events to bypass headless
      // Playwright clipboard limitations. Lexical's copy handler populates
      // the DataTransfer, which we then replay in a paste event.
      await page.evaluate(() => {
        const editor = document.querySelector(
          "[data-lexical-editor]",
        )!;
        const copyDt = new DataTransfer();
        const copyEvent = new ClipboardEvent("copy", {
          bubbles: true,
          cancelable: true,
          clipboardData: copyDt,
        });
        editor.dispatchEvent(copyEvent);

        const pasteDt = new DataTransfer();
        for (const type of copyDt.types) {
          pasteDt.setData(type, copyDt.getData(type));
        }
        const pasteEvent = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: pasteDt,
        });
        editor.dispatchEvent(pasteEvent);
      });

      const paragraphChildren = page.locator(
        "div[data-lexical-editor] .editor-paragraph:nth-child(1) > *",
      );

      expect(paragraphChildren).toHaveCount(2);
      expect(await paragraphChildren.nth(0).innerText())
        .toBe("- ");
      expect(await paragraphChildren.nth(1).innerText())
        .toBe("a");

      // After paste, selection should be collapsed (standard editor behavior).
      // Verify by typing – the character should append, not replace.
      await page.keyboard.type("b", { delay: 100 });

      expect(paragraphChildren).toHaveCount(2);
      expect(await paragraphChildren.nth(1).innerText())
        .toBe("ab");
    },
  );

  test(
    "paste into middle of list item should work correctly",
    async ({ page }) => {
      await page.keyboard.type("- ac", { delay: 100 });
      // Move cursor between "a" and "c"
      await page.keyboard.press("ArrowLeft", { delay: 100 });

      // Paste "b" via synthetic clipboard events
      await page.evaluate(() => {
        const editor = document.querySelector(
          "[data-lexical-editor]",
        )!;
        const pasteDt = new DataTransfer();
        pasteDt.setData("text/plain", "b");
        const pasteEvent = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: pasteDt,
        });
        editor.dispatchEvent(pasteEvent);
      });

      const paragraphChildren = page.locator(
        "div[data-lexical-editor] .editor-paragraph:nth-child(1) > *",
      );

      expect(paragraphChildren).toHaveCount(2);
      expect(await paragraphChildren.nth(0).innerText())
        .toBe("- ");
      expect(await paragraphChildren.nth(1).innerText())
        .toBe("abc");
    },
  );

  test(
    "typing in middle of list item sigil should not add text to sigil node",
    async ({ page }) => {
      await page.keyboard.type("- 1", { delay: 100 });
      // Move cursor 2 to the left (into the sigil "- ")
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      await page.keyboard.press("ArrowLeft", { delay: 100 });
      // Type " 1" — the "1" should end up in the content node, not sigil
      await page.keyboard.type(" 1", { delay: 100 });

      const paragraph = page.locator(
        "div[data-lexical-editor] .editor-paragraph:nth-child(1)",
      );

      await expect(paragraph).toHaveClass(/list-item/);

      const sigil = paragraph.locator(".list-item-sigil");
      const content = paragraph.locator(".list-item-content");

      await expect(sigil).toHaveText("- ");
      await expect(content).toHaveText("1 1");
    },
  );


  test(
    "saving should keep the scroll position of the note",
    async ({ page }) => {
      const lines = Array.from({ length: 80 }, (_, i) => `Line ${i}`);
      await page.keyboard.type(["# Long note", ...lines].join("\n"));
      const noteSection = page.locator("section.note");
      const scrollUp = () => noteSection.evaluate((el) => {
        el.scrollTop = 600;
      });
      const getScrollTop = () => noteSection.evaluate((el) => el.scrollTop);

      // The first save gives the note its slug.
      await scrollUp();
      await page.keyboard.press(KEY_COMBINATIONS.SAVE);
      await page.getByLabel("No unsaved changes").waitFor();
      await expect(page).toHaveURL(/\/note\/long-note$/);
      expect(await getScrollTop()).toBe(600);

      await page.keyboard.type("!");
      await scrollUp();
      await page.keyboard.press(KEY_COMBINATIONS.SAVE);
      await page.getByLabel("No unsaved changes").waitFor();
      expect(await getScrollTop()).toBe(600);

      // Opening another note still starts at its top.
      await page.click("#button_duplicate");
      await expect(page).not.toHaveURL(/\/note\/long-note$/);
      await expect.poll(getScrollTop).toBe(0);
    },
  );


  test(
    "saving should keep the scroll position of a narrow window",
    async ({ page }) => {
      // Below this width the note list is hidden and the document scrolls.
      await page.setViewportSize({ width: 1200, height: 800 });
      const lines = Array.from({ length: 80 }, (_, i) => `Line ${i}`);
      await page.keyboard.type(["# Long note", ...lines].join("\n"));
      await page.evaluate(() => {
        document.scrollingElement!.scrollTop = 600;
      });
      // Clicking the save button would scroll it into view.
      await page.keyboard.press(KEY_COMBINATIONS.SAVE);
      await page.getByLabel("No unsaved changes").waitFor();
      await expect(page).toHaveURL(/\/note\/long-note$/);
      expect(
        await page.evaluate(() => document.scrollingElement!.scrollTop),
      ).toBe(600);
    },
  );
});
