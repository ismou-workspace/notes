import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { NOTE_TITLE_MAX, type NoteContent, type NoteImage } from '../note.type.ts';
import {
  attachmentIdOf,
  NoteDocument,
  noteBodyExtensions,
  noteExtensions,
} from './note-extensions.ts';

/*
 * A note's document, read without an editor: its Markdown, its summary (what lists and cards
 * show), its images. The provider runs these on every save; the web client, on what it shows
 * before a note opens.
 */

let schema: Schema | undefined;
let markdown: MarkdownManager | undefined;

/** The schema of every note, from `noteExtensions`. */
export function noteSchema(): Schema {
  schema ??= getSchema(noteExtensions());
  return schema;
}

function markdownManager(): MarkdownManager {
  markdown ??= new MarkdownManager({ extensions: [NoteDocument, ...noteBodyExtensions()] });
  return markdown;
}

const textNode = (text: string): JSONContent[] => (text ? [{ type: 'text', text }] : []);

/** A note of that title, its text one empty paragraph (or the blocks given). */
export function emptyNoteContent(title = '', blocks: JSONContent[] = []): NoteContent {
  return {
    type: 'doc',
    content: [
      { type: 'title', content: textNode(title) },
      ...((blocks.length ? blocks : [{ type: 'paragraph' }]) as NoteContent['content']),
    ],
  };
}

/** One line of plain text, at most `max` characters. */
function oneLine(text: string, max: number): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Plain text of a node and what it holds. */
function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(textOf).join(node.type === 'doc' ? '\n' : '');
}

/** The blocks after the title. */
const bodyOf = (content: JSONContent): JSONContent[] => (content.content ?? []).slice(1);

/** The title of a note's document. */
export function titleOf(content: JSONContent): string {
  const first = content.content?.[0];
  return first?.type === 'title' ? oneLine(textOf(first), NOTE_TITLE_MAX) : '';
}

/** The same document, its title replaced. */
export function withTitle(content: NoteContent, title: string): NoteContent {
  const body = bodyOf(content) as NoteContent['content'];
  return { ...content, content: [{ type: 'title', content: textNode(title) }, ...body] };
}

/**
 * Throws when the document isn't one of a note (a node it can't hold, a title elsewhere): a
 * client sending one gets a 400.
 */
export function parseNoteContent(content: JSONContent): NoteContent {
  const node = ProseMirrorNode.fromJSON(noteSchema(), content);
  node.check();
  return node.toJSON() as NoteContent;
}

/**
 * The document of a note written in Markdown. Without a `title`, a first heading of level 1
 * becomes it.
 */
export function noteContentFromMarkdown(text: string, title?: string): NoteContent {
  const blocks = (markdownManager().parse(text).content ?? []).filter(Boolean);
  let heading = title;
  if (heading === undefined && blocks[0]?.type === 'heading' && blocks[0].attrs?.level === 1) {
    heading = textOf(blocks.shift() as JSONContent);
  }
  return parseNoteContent(emptyNoteContent(oneLine(heading ?? '', NOTE_TITLE_MAX), blocks));
}

/** Blocks as Markdown. */
function blocksToMarkdown(blocks: JSONContent[]): string {
  if (!blocks.length) return '';
  return markdownManager().serialize({ type: 'doc', content: blocks }).trim();
}

/**
 * A note as Markdown: its title as a first heading, then its text. Its images stay
 * `attachment:<id>` unless `imageUrl` says where each one is.
 */
export function noteToMarkdown(
  content: JSONContent,
  imageUrl?: (imageId: string) => string,
): string {
  const blocks = imageUrl ? mapImages(bodyOf(content), imageUrl) : bodyOf(content);
  const title = titleOf(content);
  const body = blocksToMarkdown(blocks);
  return [title ? `# ${title}` : '', body].filter(Boolean).join('\n\n').concat('\n');
}

function mapImages(blocks: JSONContent[], imageUrl: (imageId: string) => string): JSONContent[] {
  return blocks.map((node) => {
    const id = node.type === 'image' ? attachmentIdOf(node.attrs?.src) : undefined;
    if (id) return { ...node, attrs: { ...node.attrs, src: imageUrl(id) } };
    return node.content ? { ...node, content: mapImages(node.content, imageUrl) } : node;
  });
}

/** Every node of a document, depth first. */
function* nodesOf(node: JSONContent): Generator<JSONContent> {
  yield node;
  for (const child of node.content ?? []) yield* nodesOf(child);
}

/** The ids of the images a document shows. */
export function imageIdsOf(content: JSONContent): string[] {
  const ids = new Set<string>();
  for (const node of nodesOf(content)) {
    const id = node.type === 'image' ? attachmentIdOf(node.attrs?.src) : undefined;
    if (id) ids.add(id);
  }
  return [...ids];
}

/** Preview of a card: at most this many characters of Markdown, and of blocks. */
const PREVIEW_MAX = 600;
const PREVIEW_BLOCKS = 12;
const EXCERPT_MAX = 200;
/** Text indexed for search: enough for any note one writes by hand. */
const SEARCH_TEXT_MAX = 100_000;

export interface NoteSummary {
  title: string;
  excerpt: string;
  preview: string;
  words: number;
  tasks: { total: number; done: number };
  /** Its first image, by id (its size, when the document knows it). */
  image: (Pick<NoteImage, 'id'> & Partial<Pick<NoteImage, 'width' | 'height'>>) | null;
  /** Its title and text, lower-cased: what a search matches. */
  searchText: string;
}

/** What lists, cards and searches show of a note, from its document. */
export function summarizeNote(content: JSONContent): NoteSummary {
  const title = titleOf(content);
  const body = bodyOf(content);
  const text = body.map(textOf).join('\n');
  let total = 0;
  let done = 0;
  let image: NoteSummary['image'] = null;
  for (const node of nodesOf(content)) {
    if (node.type === 'taskItem') {
      total += 1;
      if (node.attrs?.checked) done += 1;
    }
    if (!image && node.type === 'image') {
      const id = attachmentIdOf(node.attrs?.src);
      const width = Number(node.attrs?.width) || undefined;
      const height = Number(node.attrs?.height) || undefined;
      if (id) image = { id, width, height };
    }
  }
  const previewBlocks: JSONContent[] = [];
  let length = 0;
  for (const block of body) {
    if (previewBlocks.length >= PREVIEW_BLOCKS || length >= PREVIEW_MAX) break;
    if (block.type === 'image' || (block.type === 'paragraph' && !block.content?.length)) continue;
    previewBlocks.push(block);
    length += textOf(block).length;
  }
  const preview = blocksToMarkdown(previewBlocks);
  return {
    title,
    excerpt: oneLine(text, EXCERPT_MAX),
    preview: preview.length > PREVIEW_MAX * 2 ? `${preview.slice(0, PREVIEW_MAX * 2)}…` : preview,
    words: text.split(/\s+/).filter(Boolean).length + title.split(/\s+/).filter(Boolean).length,
    tasks: { total, done },
    image,
    searchText: `${title}\n${text}`.toLowerCase().slice(0, SEARCH_TEXT_MAX),
  };
}

/** A note's file name: its title, without what file systems refuse. */
export function noteFileName(title: string, fallback: string): string {
  const name = title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${(name || fallback).slice(0, 120)}.md`;
}
