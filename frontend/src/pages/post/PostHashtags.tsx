import { getPostHashtags } from "../../utils/postHashtags";

// 게시글의 태그를 화면에서 구분해 읽을 수 있도록 표시한다.
export default function PostHashtags({ category }: { category?: string | null }) {
  return getPostHashtags(category).map((tag) => <span className="post-hashtag" key={tag}>#{tag}</span>);
}
