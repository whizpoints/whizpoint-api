import { BufferJSON, initAuthCreds } from '@whiskeysockets/baileys';

/**
 * In-memory Baileys auth state backed by a debounced snapshot callback.
 * The caller persists the full snapshot (creds + Signal key store) to Turso.
 */
export function createAuthState(initial, onChange) {
  const creds = initial?.creds
    ? JSON.parse(JSON.stringify(initial.creds), BufferJSON.reviver)
    : initAuthCreds();

  const store = initial?.keys
    ? JSON.parse(JSON.stringify(initial.keys), BufferJSON.reviver)
    : {};

  const snapshot = () => JSON.parse(JSON.stringify({ creds, keys: store }, BufferJSON.replacer));

  const state = {
    creds,
    keys: {
      get: async (type, ids) => {
        const data = {};
        for (const id of ids) {
          const value = store[type]?.[id];
          if (value !== undefined) data[id] = value;
        }
        return data;
      },
      set: async (data) => {
        for (const [type, values] of Object.entries(data)) {
          store[type] = store[type] || {};
          for (const [id, value] of Object.entries(values)) {
            if (value === null || value === undefined) delete store[type][id];
            else store[type][id] = value;
          }
        }
        if (onChange) onChange();
      },
    },
  };

  return { state, snapshot, saveCreds: () => onChange && onChange() };
}

export function serializeAuthSnapshot(snapshot) {
  return JSON.stringify(snapshot, BufferJSON.replacer);
}

export function deserializeAuthSnapshot(text) {
  return JSON.parse(text, BufferJSON.reviver);
}
