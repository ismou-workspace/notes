# Notes

Notes, checklists and ideas, written together in real time. Every note is a `notes.note` entity: it is shared like any entity of Ismou (the core keeps its shares), searched by the assistant and listed by other apps through the core.

## What it does

- **Overview**: every note the account reaches (its own and those shared with it) as cards, the start of its text or its first picture, tinted by the note's colour. The notes it pinned come first. The sidebar lists them too, under the overview.
- **A blank page**: a note is a title, then blocks. No toolbar: selecting text shows a bar (bold, italic, underline, strike, code, link, highlight, heading, lists, quote); `/` inserts a block (headings, lists, checklists, quote, code, image, table, divider); a grip moves blocks. Markdown shortcuts work as typed (`# `, `- `, `[ ] `, `> `, `` ` ``).
- **Live editing**: everyone with the note open edits the same document, each caret named. A reader sees changes arrive, and can't type.
- **Pictures**: dropped, pasted or picked; resized (2560 px at most) and stored privately, served only through the note.
- **Arranging**, each account its own way: pins, the archive, and labels (only their owner sees them).
- **Colours**: a note's colour is the note's own: everyone sees it.
- **Trash**: a note in the trash can't be changed, only restored; it is deleted for good 30 days later.
- **History**: a version every ten minutes of editing, and before any replacement through the API; any version can be restored, for everyone at once.
- **Focus**: the bar over an open note has no ground of its own, and hides as soon as typing starts; moving the pointer brings it back.
- **Export**: copied (Markdown as text, HTML for rich pasting), downloaded as Markdown, or printed alone; and a copy of a note (without its pictures).
- **Search** (⌘K / Ctrl K) through titles and texts.
- **The assistant** knows what the page shows, opens notes and lists. On an open note it reads the text whole and, when the person may edit it, rewrites it, adds to it (at the start, the end or the selection) or renames it, in the person's editor: everyone editing sees it at once, and Ctrl/⌘ Z takes it back.
- **Offline**: each device keeps a copy of the notes it opened (IndexedDB): they open at once, and what is typed offline is sent once back online.

There is no import from other note apps.

## The document

`contracts/src/editor` holds the schema both sides build from (Tiptap, headless): a `doc` of a `title` then `block+`. Images point at the note's own pictures (`attachment:<id>`), never at a URL. Highlights take a colour of the palette, links only `http(s)` and `mailto`. Stored documents may hold anything the schema ever held: nodes and marks are only ever added.

The server keeps each note as its Yjs state (the live document) and its ProseMirror JSON, and derives what lists need: title, excerpt, preview (Markdown, the cards'), first picture, words, tasks, search text.

## Live editing

The web client opens a WebSocket on `/api/collaboration` (Hocuspocus). The upgrade goes through the app's guards: the page's origin must be the app's, and the session cookie names the account. The document's name is `<ownerId>/<noteId>`, its token the share it is reached through (`{ "via": … }`).

Before a document opens, the server reads the note through the core as that account: the core answers what its shares grant. Reading lets in read-only; writing needs the share's `write`, the app's `notes.note:write` and a note out of the trash. Access is checked again every minute and whenever the note changes (trash, restore, deletion): writing is taken away by a message (`{ "type": "access", "writable": false }`), the editor closed when the note can't be read any more. Refusals name their reason: `unauthorized`, `forbidden`, `not-found`.

Edits are saved two seconds after typing settles (ten at most). A change through the API (a new text, a restored version) goes into the live document as the smallest difference, so editors keep their carets.

## The API

The core reaches the notes as their provider (`/.well-known/ismou/…`): list (`search`, `trashed`), read, create (`title`, `markdown` or `content`, `color`), update (the same, and `trashed`), delete; and the operations `markdown`, `content`, `images` (upload), `image`, `versions`, `version`, `restore-version`.

The app's own API, for its web client: `GET /api/organization` (labels and places), `POST /api/labels`, `PATCH`/`DELETE /api/labels/:labelId`, `PUT /api/places` (pin, archive, label a note).

## Live updates

Pages refresh by themselves when what they show changes elsewhere (see the platform's [Live updates](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/live-updates.md)). Writes through the core report themselves; Notes reports the rest:

- `notes.note` `updated` when live editing saves a changed text (its title, excerpt and preview in lists), once per save;
- `notes.note` `deleted` for each note the maintenance deletes from the trash;
- the topic `organization` (`NOTES_TOPICS`, the root of the web client's organization query) for each account whose labels or places change: its own routes, and the places a note deleted for good takes with it.

The history's queries are the note's (`['entities', 'notes.note', 'versions' | 'version', …]`).

## Maintenance

Every six hours: notes in the trash for 30 days are deleted, and pictures no note nor version shows any more for a week are dropped. An account deleted takes its notes, pictures, labels and places with it.
