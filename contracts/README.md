# @ismou-workspace/notes-contracts

The `notes.note` entity type of Ismou's Notes app, the document of a note (`./editor`) and the DTOs of its API (`./api`).

- `.`: the entity type (`noteType`), its data, its input, its tools and its operations (Markdown, content, images, versions, list items).
- `./editor`: the Tiptap schema of a note (a title, then blocks), shared by the editor and the server, its Markdown both ways, the summary its cards show and the items of its checklists.
- `./api`: the app's own API: labels, where each account keeps a note (pinned, archived, labelled), preferences, the trash, and the live editing protocol.

Apps never know each other: the entities come through the core, and these types describe them.

## Documentation

- [Notes](https://github.com/ismou-workspace/notes/blob/main/docs/notes.md)
- [The platform's documentation](https://github.com/ismou-workspace/sdk/tree/main/docs): architecture, conventions, design system.

## License

[MIT](LICENSE)
