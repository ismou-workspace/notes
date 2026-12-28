# Notes

Notes and checklists, written together in real time. Every note is a `notes.note` entity: it is shared like any entity of Ismou (the core keeps its shares), searched by Artemis and listed by other apps through the core.

## Kinds

A note is a **page** of text or a **list** to tick. The kind is chosen when the note is made and never changes.

- A page is a title, then blocks: paragraphs, headings, lists, checklists, quotes, code, tables, dividers and pictures. Selected text shows a bar of formats; `/` inserts a block; a grip moves blocks; Markdown shortcuts work as typed.
- A list is a title, then one checklist, three levels deep at most. Enter adds an item, Tab indents, pasted lines become items.

A note also has a colour (one of six tints) and may have a cover, a picture above its text.

## What belongs to whom

| Data                              | Whose                                             |
| --------------------------------- | ------------------------------------------------- |
| title, text, colour, cover, trash | the note's: everyone who reaches it sees the same |
| pinned, archived, labels          | each account's, for any note it reaches           |
| layout, order, settings           | each account's, for all its notes                 |

Only the owner moves a note to the trash or deletes it. Others leave it.

## The document

`contracts/src/editor` holds the schema both sides build from (Tiptap, headless): a `doc` of a `title` then `block+`. One rule: **stored documents may hold anything the schema ever held, so nodes and marks are only ever added.** Images point at the note's own pictures (`attachment:<id>`), never at a URL; highlights take one of the six tints; links only `http(s)` and `mailto`.

The server keeps each note as its Yjs state (the live document) and its ProseMirror JSON, and derives what the walls and the search need: title, excerpt, preview, a list's first items, pictures, words, tasks and search text (lower case, without accents).

## Live editing

The web client opens a WebSocket on `/api/collaboration` (Hocuspocus). The upgrade goes through the app's guards: the page's origin must be the app's, and the session cookie names the account. The document's name is `<ownerId>/<noteId>`, its token the share it is reached through (`{ "via": … }`).

Before a document opens, the server reads the note through the core as that account. Reading lets in read-only; writing needs the share's `write`, the app's `notes.note:write` and a note out of the trash. Access is checked again every minute and whenever the note changes: writing is taken away by a message (`{ "type": "access", "writable": false }`), the editor closed when the note can't be read any more. Refusals name their reason: `unauthorized`, `forbidden`, `not-found`.

A change through the API (a tool, a restored version) goes into the live document as the smallest difference, so editors keep their carets.

## Versions and undo

The server keeps a version every ten minutes of editing and before any replacement through the API, 100 per note at most. A version can be restored, for everyone at once; ticking from a card makes none. Each change of the text raises the note's `revision`: an undo names the one it follows and is refused once someone wrote since.

## Tools

What Artemis and other callers do to a note: `create`, `append`, `replace`, `rename`, `tick`, `color`, `organize` (pin, archive, labels), `trash`, `restore`, `revert` and `delete` (only from the trash). Their texts are in both languages in `contracts/src/note.tools.ts`. On an open page Artemis also reads the selection and writes at the caret, one step of the editor's history.

## The API

The core reaches the notes as their provider: list, read, create, update, delete, the tools, and the operations `markdown`, `content`, `images`, `image`, `versions`, `version`, `restore-version` and `items`.

The web client's own API (`contracts/src/api`): `/api/labels`, `/api/places`, `/api/preferences`, `/api/trash` and the WebSocket.

## Settings and export

In the platform's Settings, per account: what a new note is (page or list), working offline, spell checking, and **Export all**, a tar of every note the account owns outside the trash, as Markdown with its pictures.

One note is copied (Markdown as text, HTML for rich pasting), sent by email, downloaded as Markdown or printed.

## Offline

Each device keeps a copy of the notes it opened (IndexedDB, one database per account and note), with the access the account last had.

- Writing in an open note goes on without the network, and is sent and merged when it is back.
- A note opened on this device opens from a page still open. One never opened says it isn't there yet.
- Nothing else is done or queued offline: creating, arranging, colours, pictures, trash, sharing, versions.
- There is no service worker: reloading needs the network.
- With the setting off no copy is made, those there are deleted, and leaving with unsent text asks first.

## Live updates and maintenance

Pages refresh by themselves when what they show changes elsewhere (see the platform's [Live updates](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/live-updates.md)): Notes reports what the core's writes don't, live editing's saves and the account's labels, places and preferences.

Once a day, searches are indexed again where their rules changed, notes in the trash for 30 days are deleted, and pictures no note nor version has shown for a week are dropped. An account deleted takes its notes, pictures, labels and places with it.

There is no import from other note apps.
