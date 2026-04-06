export interface DbTempSession {
  id: string;
  key: string;
  value: any; // value is JSONB in DB, we'll cast it to T in service
  expires_at: string;
  created_at: string;
}

export interface ISessionStoreService {
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  get<T>(key: string): Promise<T | null>;
  delete(key: string): Promise<void>;
  cleanup(): Promise<number>;
}
