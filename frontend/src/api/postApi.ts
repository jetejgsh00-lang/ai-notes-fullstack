import api from "./axios";

export interface Post {
  id: number;
  title: string;
}

export async function fetchPost(signal?: AbortSignal): Promise<Post[]> {
  const response = await api.get<Post[]>("/posts", { signal });
  return response.data;
}
