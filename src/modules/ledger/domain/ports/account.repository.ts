import { Account } from '../entities/account';

export interface AccountRepository {
  findById(id: string): Promise<Account | null>;
  findByIds(ids: string[]): Promise<Map<string, Account>>;
  findByOwnerId(ownerId: string): Promise<Account[]>;
  insert(account: Account): Promise<void>;
}
