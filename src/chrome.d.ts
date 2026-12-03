declare const chrome: {
  runtime: {
    getURL(path: string): string;
    sendMessage(message: unknown): Promise<unknown>;
    onMessage: {
      addListener(
        cb: (
          message: { type?: string; target?: string; text?: string; word?: string; prev?: string; choice?: string; kind?: string; additions?: unknown; rule?: string; lang?: string; tone?: string; userWords?: unknown },
          sender: unknown,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
    };
    onInstalled: { addListener(cb: () => void): void };
    openOptionsPage(): Promise<void>;
    onStartup: { addListener(cb: () => void): void };
    getContexts?(filter: {
      contextTypes?: string[];
      documentUrls?: string[];
    }): Promise<Array<{ contextType: string }>>;
  };
  action: { onClicked: { addListener(cb: () => void): void } };
  offscreen: {
    createDocument(opts: { url: string; reasons: string[]; justification: string }): Promise<void>;
  };
  storage: {
    local: {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
    onChanged: {
      addListener(
        cb: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
      ): void;
    };
  };
};
