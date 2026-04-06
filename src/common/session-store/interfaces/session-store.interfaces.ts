export interface ISessionStoreService {
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  get<T>(key: string): Promise<T | null>;
  delete(key: string): Promise<void>;
  cleanup(): Promise<number>;
}
