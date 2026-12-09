// 최근 검색어를 조회·기록·삭제한다.
import api from "./axios";

export interface SearchHistory {
  id: number;
  keyword: string;
  createdAt: string;
}
//기록
export async function fetchSearchHistory(): Promise<SearchHistory[]> {
  const { data } = await api.get<SearchHistory[]>("/search-history");
  return data;
}
//검색어 저장
export async function saveSearchHistory(keyword: string): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );

  await api.post(
    "/search-history",
    { keyword },
    { headers: { [csrf.headerName]: csrf.token } },
  );
}
//검색 기록 삭제
export async function deleteSearchHistory(id: number): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  await api.delete(`/search-history/${id}`, {
    headers: { [csrf.headerName]: csrf.token },
  });
}
