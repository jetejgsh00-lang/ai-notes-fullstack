import api from "./axios";
import type { BoardRoomId } from "../utils/boardRooms";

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
  roomId?: BoardRoomId;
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
  parentCommentId?: number | null;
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
  parentCommentId?: number,
): Promise<number> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  const { data: commentId } = await api.post<number>(
    `/posts/${postId}/comments`,
    { content, parentCommentId },
    { headers: { [csrf.headerName]: csrf.token } },
  );

  return commentId;
}

// 댓글 수정과 삭제는 기존 작성자 확인 API를 사용한다.
export async function updatePostComment(comment: PostComment, content: string): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>("/users/csrf");
  await api.put(`/posts/${comment.postId}/comments/${comment.id}`, { content }, {
    headers: { [csrf.headerName]: csrf.token },
  });
}

export async function deletePostComment(comment: PostComment): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>("/users/csrf");
  await api.delete(`/posts/${comment.postId}/comments/${comment.id}`, {
    headers: { [csrf.headerName]: csrf.token },
  });
}

export async function createPost(
  title: string,
  content: string,
  contentBlocks?: string,
  category?: string,
  roomId?: BoardRoomId,
): Promise<void> {
  const { data: csrf } = await api.get<{
    headerName: string;
    token: string;
  }>("/users/csrf"); //응답데이터를 꺼내 씀csrf

  await api.post(
    "/posts",
    { title, content, contentBlocks, category, roomId },
    { headers: { [csrf.headerName]: csrf.token } },
  ); // CSRF 토큰을 헤더에 담아 게시글을 등록한다.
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
