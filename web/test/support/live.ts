import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { COLLABORATION_FIELD } from '@ismou-workspace/notes-contracts/api';
import * as Y from 'yjs';
import type {
  Awareness,
  Connect,
  ConnectOptions,
  LiveEvents,
} from '../../src/features/editor/connection';

const element = (name: string, ...children: (Y.XmlElement | Y.XmlText)[]) => {
  const made = new Y.XmlElement(name);
  made.insert(0, children);
  return made;
};

export const textElement = (name: string, text: string) =>
  element(name, ...(text ? [new Y.XmlText(text)] : []));

/** A list's items, as the server would hold them. */
export function fillList(document: Y.Doc, title: string, items: [string, boolean][]) {
  const lines = items.map(([text, checked]) => {
    const item = element('taskItem', textElement('paragraph', text));
    item.setAttribute('checked', checked as unknown as string);
    return item;
  });
  document
    .getXmlFragment(COLLABORATION_FIELD)
    .insert(0, [textElement('title', title), element('taskList', ...lines)]);
}

/** A note's document as the server would hold it: its title, then a line per paragraph. */
export function fillDocument(document: Y.Doc, title: string, paragraphs: readonly string[] = ['']) {
  document
    .getXmlFragment(COLLABORATION_FIELD)
    .insert(0, [
      textElement('title', title),
      ...paragraphs.map((text) => textElement('paragraph', text)),
    ]);
}

export interface FakeConnection {
  options: ConnectOptions;
  events: LiveEvents;
  document: Y.Doc;
  awareness: Awareness;
  forgotten: boolean;
  destroyed: boolean;
}

/** Live editing without a server: the document is made here, and the test answers for it. */
export function fakeLive(answer: (connection: FakeConnection) => void) {
  const connections: FakeConnection[] = [];
  const connect: Connect = (options, events) => {
    const document = new Y.Doc();
    const socket = new HocuspocusProviderWebsocket({ url: 'ws://live.test', autoConnect: false });
    const provider = new HocuspocusProvider({
      websocketProvider: socket,
      name: options.name,
      document,
    });
    const connection: FakeConnection = {
      options,
      events,
      document,
      awareness: provider.awareness as Awareness,
      forgotten: false,
      destroyed: false,
    };
    connections.push(connection);
    queueMicrotask(() => {
      if (!connection.destroyed) answer(connection);
    });
    return {
      document,
      awareness: connection.awareness,
      forget: async () => {
        connection.forgotten = true;
      },
      destroy: () => {
        connection.destroyed = true;
        provider.destroy();
        socket.destroy();
        document.destroy();
      },
    };
  };
  return { connect, connections };
}
