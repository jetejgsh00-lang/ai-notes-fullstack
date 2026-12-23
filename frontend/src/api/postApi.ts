import api, { csrfHeaders } from "./axios";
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
type PostSummary = Omit<Post, "content" | "contentBlocks">;

export interface PostPage {
  items: PostSummary[];
  page: number;
  totalPages: number;
}

// 검색 조건과 페이지 번호를 서버에 보내고, 현재 페이지의 목록만 받는다.
export async function fetchPost(
  params: { page: number; room?: BoardRoomId; field: string; q: string },
  signal?: AbortSignal,
): Promise<PostPage> {
  const response = await api.get<PostPage>("/posts", { params, signal });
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

// 글 상세 화면에서 댓글과 답글을 함께 가져온다.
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
  const { data: commentId } = await api.post<number>(
    `/posts/${postId}/comments`,
    { content, parentCommentId },
    { headers: await csrfHeaders() },
  );

  return commentId;
}

// 댓글 수정과 삭제는 기존 작성자 확인 API를 사용한다.
export async function updatePostComment(comment: PostComment, content: string): Promise<void> {
  await api.put(`/posts/${comment.postId}/comments/${comment.id}`, { content }, {
    headers: await csrfHeaders(),
  });
}

export async function deletePostComment(comment: PostComment): Promise<void> {
  await api.delete(`/posts/${comment.postId}/comments/${comment.id}`, {
    headers: await csrfHeaders(),
  });
}

export async function createPost(
  title: string,
  content: string,
  contentBlocks?: string,
  category?: string,
  roomId?: BoardRoomId,
): Promise<void> {
  await api.post(
    "/posts",
    { title, content, contentBlocks, category, roomId },
    { headers: await csrfHeaders() },
  ); // CSRF 토큰을 헤더에 담아 게시글을 등록한다.
}

//삭제함수
export async function deletePost(postId: number): Promise<void> {
  await api.delete(`/posts/${postId}`, {
    headers: await csrfHeaders(),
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
  await api.put(
    `/posts/${postId}`,
    { title, content, contentBlocks, category },
    { headers: await csrfHeaders() },
  ); //본문에 넘김
}
