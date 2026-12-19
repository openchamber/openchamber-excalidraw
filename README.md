# Excalidraw for OpenChamber

Draw in `.excalidraw` files and Obsidian `.excalidraw.md` drawings right in OpenChamber's Files view.

Open a matching file and you get the Excalidraw canvas instead of the text. OpenChamber keeps the file: Cmd/Ctrl+S, autosave, the unsaved-changes prompt, and changes made on disk work the same as for any other file. The source toggle shows the file's text, and fullscreen gives the canvas the whole window.

## Agent bridge

Agents can read and update a drawing that is open on screen, with no helper process. The file is always the source of truth.

**Writing.** An agent edits the `.excalidraw` file like any other file. When the canvas is open, OpenChamber hands the editor the changed file and it reloads with the new drawing; if the drawing is not open, the change is simply on disk for the next open.

For larger drawings, or to confirm the write landed, the agent can instead write an `ExcalidrawDraw` block in its reply. The block is an openui-lang Item: it only renders when the call sits inside `root = Stack([...])` in a fenced `openui-lang` block. A bare `ExcalidrawDraw(...)` line is rejected by the parser before the extension ever sees it, which does not mean the extension is broken. Wrap the call, and prefer single-quoted strings for `content` so scene JSON needs no escaping:

~~~
```openui-lang
root = Stack([ExcalidrawDraw('docs/board.excalidraw', '{"type":"excalidraw","elements":[]}')])
```
~~~

The block shows the path and size and a **Write drawing** button. The click writes the file through OpenChamber (atomic, inside the open project), the open editor picks the change up live, and the block answers the agent with the result. The answer only reaches the agent from a real user click: the host refuses `answerBlock` without user activation, so an automated or synthetic click may write the file but sends no answer. The extension refuses any path outside the project, any file that is not `.excalidraw` or `.excalidraw.md`, and any content that would not open as a drawing, before it ever writes. Block arguments are capped at 16 000 characters, so bigger scenes go through the file edit above.

**Reading.** Everything the canvas saves reaches the file on disk, so the agent reads the file back with its ordinary file tools.

The block needs OpenChamber 2.7.0 or newer, the first release with chat blocks; the manifest's `engines` field says so, and writing files needs the `files` capability the user approves at install.

Obsidian drawings are written back in place. Frontmatter, text elements, and everything outside the `## Drawing` block stay as they were, and compressed drawings stay compressed.

## Install

In OpenChamber, open Settings → Extensions and add this repository's Git URL. Web and desktop only; the phone app shows the file's text.

## What's not here

- Mermaid and text-to-diagram. The converter is about two thousand modules on its own, so this build leaves it out and hides its menu entries.
- Export and "save as image". OpenChamber owns the file, and the canvas can't write elsewhere.

Excalidraw loads its hand-drawn fonts from the esm.sh CDN the first time you open a drawing.

## Build

```bash
bun install
bun run build   # writes editor/main.js, editor/main.css, and block/main.js
bun run test
bun run typecheck
```

The built files are committed: OpenChamber installs extensions without building them. Bump `version` in `package.json` to ship an update through Git.

## Credits

The canvas integration started in OpenChamber itself, contributed by [Maksym Mospanenko](https://github.com/mmospanenko) in [openchamber#4064](https://github.com/openchamber/openchamber/pull/4064), and moved here when Excalidraw became an extension.

## License

MIT. Excalidraw itself is MIT, © Excalidraw.
