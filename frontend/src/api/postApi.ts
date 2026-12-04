import api from "./axios";

//공용 게시판
export interface Post {
  id: number;
  title: string;
  userId: number;
  content: string;
  authorNickname?: string;
  createdAt?: string;
  contentBlocks?: string | null;
  category?: string | null;
}
//게시글 목록
export async function fetchPost(signal?: AbortSignal): Promise<Post[]> {
  const response = await api.get<Post[]>("/posts", { signal });
  return response.data;
}
//게시글 한건을 조회
export async function fetchPostDetail(
  postId: string,
  signal?: AbortSignal,
): Promise<Post> {
  const { data } = await api.get<Post>(`/posts/${postId}`, { signal });
  return data;
}
//댓글목록 불러오기
export interface PostComment {
  id: number;
  postId: number;
  userId: number;
  authorNickname: string;
  content: string;
  createdAt: string;
}

export async function fetchPostComments(
  postId: string,
  signal?: AbortSignal,
): Promise<PostComment[]> {
  //댓글 배열받아서 반환
  const { data } = await api.get<PostComment[]>(`/posts/${postId}/comments`, {
    signal,
  });
  return data;
}
//댓글등록
export async function createPostComment(
  postId: number,
  content: string,
): Promise<number> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  const { data: commentId } = await api.post<number>(
    `/posts/${postId}/comments`,
    { content },
    { headers: { [csrf.headerName]: csrf.token } },
  );

  return commentId;
}

export async function createPost(
  title: string,
  content: string,
  contentBlocks?: string,
  category?: string,
): Promise<void> {
  const { data: csrf } = await api.get<{
    headerName: string;
    token: string;
  }>("/users/csrf"); //응답데이터를 꺼내 씀csrf

  await api.post(
    "/posts",
    { title, content, contentBlocks, category },
    { headers: { [csrf.headerName]: csrf.token } },
  ); //해더에서 토큰을 담아서 글등록요청
}

//삭제함수
export async function deletePost(postId: number): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );

  await api.delete(`/posts/${postId}`, {
    headers: { [csrf.headerName]: csrf.token },
  });
}

//게시글 수정
export async function updatePost(
  postId: number,
  title: string,
  content: string,
  contentBlocks?: string,
  category?: string,
): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );

  await api.put(
    `/posts/${postId}`,
    { title, content, contentBlocks, category },
    { headers: { [csrf.headerName]: csrf.token } },
  ); //본문에 넘김
}
