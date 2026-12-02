declare module 'cloudflare:workers' {
  interface PilotR2Object {
    arrayBuffer(): Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
  }
  interface PilotR2Bucket {
    get(key: string): Promise<PilotR2Object | null>;
    put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  }
  export const env: {
    MEDIA: PilotR2Bucket;
    PILOT_SECRET?: string;
    PILOT_IDENTITIES?: string;
    PILOT_EDITORS?: string;
    PILOT_EDITOR_SECRET?: string;
    PILOT_IMPORT_SECRET?: string;
  };
  export abstract class WorkerEntrypoint<Env = {
    PILOT_SECRET?: string;
    PILOT_IDENTITIES?: string;
    PILOT_EDITORS?: string;
    PILOT_EDITOR_SECRET?: string;
    PILOT_IMPORT_SECRET?: string;
  }> {
    env: Env;
  }
}
