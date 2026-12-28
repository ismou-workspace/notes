import { TINTS } from '@ismou-workspace/contracts';
import { z } from 'zod';

/* What both a note's data and its tools say: kept apart so that neither imports the other. */

/** A page of text, or a list to tick. Chosen when the note is made; it never changes. */
export const NOTE_KINDS = ['page', 'list'] as const;
export const NoteKindSchema = z.enum(NOTE_KINDS);
export type NoteKind = z.infer<typeof NoteKindSchema>;

/** The design system's tints: what a note, a label or a highlight can take. */
export const NOTE_COLORS = TINTS;
export const NoteColorSchema = z.enum(NOTE_COLORS);
export type NoteColor = z.infer<typeof NoteColorSchema>;

/** Longest title, in characters. */
export const NOTE_TITLE_MAX = 300;
/** Largest Markdown a client may send to create or replace a note's text. */
export const NOTE_MARKDOWN_MAX = 1024 * 1024;

/** What a change of the text answers: how to take it back. */
export const NoteTextUndoSchema = z.object({ id: z.string().min(1), revision: z.int().min(1) });
export type NoteTextUndo = z.infer<typeof NoteTextUndoSchema>;
