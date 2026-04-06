import { Category } from '../../categories/categories.service';
import { DbProduct } from '../../../common/interfaces/database.interfaces';

export class HomePageDto {
  siteConfig: Record<string, string | null>;
  categories: Category[];
  featuredProducts: DbProduct[];
  bestsellers: DbProduct[];
}
