import api from './api';

export interface FoodCategory {
  id: number;
  name: string;
  description?: string;
}

/** Food categories used by donation and inventory forms. */
export const getFoodCategories = async (): Promise<FoodCategory[]> => {
  const response = await api.get<FoodCategory[]>('/inventory/food-categories');
  return response.data;
};
